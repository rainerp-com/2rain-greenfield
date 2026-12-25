// postgres-suite: postgres-540 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1 on a database: the dates of the charter, by three trades
 * that share one part (`record-follows-fixture.ts`).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../packages/runtime/src/record-follows.js';
import { LINE } from '../helpers/record-follows-fixture.js';
import {
  followsWorld,
  type FollowsWorld,
} from '../helpers/record-follows-world.js';

const J12 = '2031-06-12';
const J15 = '2031-06-15';
const J18 = '2031-06-18';

async function confirmedLine(w: FollowsWorld, name: string, stops?: string) {
  const order = await w.add('order', { name: `O-${name}` });
  await w.move('order', order.recordId, 'confirm');
  const line = await w.line(order.recordId, name, stops);
  return { order: order.recordId, line: line.recordId, made: line };
}

test('a record that follows: made, moved and called off with the first one', async (t) => {
  await followsWorld(async (w) => {
    await t.test(
      'today: the button alone, without the part, is pressed by hand and once',
      async () => {
        const { line } = await confirmedLine(w, 'L-today');
        assert.deepEqual(await w.plan('collection', line), []);
      },
    );

    await t.test(
      'H1: a stop on 12 June plans one collection for 12 June, and says so first',
      async () => {
        const { line } = await confirmedLine(w, 'L1');
        const saved = await w.edit(LINE, line, { stops_on: J12 });
        const said = [
          'Collection for 12 June 2031 is planned (Line “L1”).',
          'Check for 12 June 2031 is planned (Collection “L1”).',
        ];
        assert.deepEqual(saved.read, said);
        assert.deepEqual(saved.notes, said);
        assert.deepEqual(await w.plan('collection', line), [`planned ${J12}`]);
        const [job] = await w.following('collection', line);
        assert.deepEqual(await w.plan('check', job!.recordId), [
          `planned ${J12}`,
        ]);

        const moved = await w.edit(LINE, line, { stops_on: J15 });
        assert.deepEqual(moved.read, [
          'Collection “L1” moves from 12 June 2031 to 15 June 2031 (Line “L1”).',
          'Check “L1” moves from 12 June 2031 to 15 June 2031 (Collection “L1”).',
        ]);
        const after = await w.following('collection', line);
        assert.deepEqual(
          after.map(({ recordId, day }) => [recordId, day]),
          [[job!.recordId, J15]],
          'the same collection moved',
        );

        await w.move('collection', job!.recordId, 'leave');
        const late = await w.edit(LINE, line, { stops_on: J18 });
        assert.deepEqual(late.read, [
          'Collection “L1” is started already, so it stays as it is, on 15 June 2031 (Line “L1”).',
        ]);
        assert.deepEqual(await w.plan('collection', line), [
          `under_way ${J15}`,
        ]);
        assert.deepEqual(await w.plan('check', job!.recordId), [
          `planned ${J15}`,
        ]);
      },
    );

    await t.test(
      'H2: the order goes back to a quote: first stage called off, started named; and up again',
      async () => {
        const { order, line } = await confirmedLine(w, 'L2a', J12);
        const second = await w.line(order, 'L2b', J12);
        const [one] = await w.following('collection', line);
        const [two] = await w.following('collection', second.recordId);
        assert.ok(one && two, 'two lines on one day have one collection each');
        assert.notEqual(one.recordId, two.recordId);
        await w.move('collection', two.recordId, 'leave');
        const back = await w.move('order', order, 'back_to_quote');
        assert.deepEqual([...back.read].sort(), [
          'Check “L2a” for 12 June 2031 is called off (Collection “L2a”).',
          'Collection “L2a” for 12 June 2031 is called off (Line “L2a”).',
          'Collection “L2b” is started already, so it stays as it is, on 12 June 2031 (Line “L2b”).',
        ]);
        assert.deepEqual(await w.plan('collection', line), [
          `not_needed ${J12}`,
        ]);
        assert.deepEqual(await w.plan('collection', second.recordId), [
          `under_way ${J12}`,
        ]);
        // While it is a quote a new date plans nothing.
        const quoted = await w.edit(LINE, line, { stops_on: J15 });
        assert.deepEqual(quoted.read, []);
        const again = await w.move('order', order, 'confirm');
        assert.ok(
          again.read.includes(
            'Collection “L2a” is taken up again for 15 June 2031 (Line “L2a”).',
          ),
          JSON.stringify(again.read),
        );
        const now = await w.following('collection', line);
        assert.deepEqual(
          now.map(({ recordId, stage, day }) => [recordId, stage, day]),
          [[one.recordId, 'planned', J15]],
          'back and forth again: one record',
        );
        assert.deepEqual(await w.plan('check', one.recordId), [
          `planned ${J15}`,
        ]);
      },
    );

    await t.test(
      'H3: planned on another day by hand, called off by hand, the date taken away',
      async () => {
        const { line } = await confirmedLine(w, 'L3', J12);
        const [job] = await w.following('collection', line);
        await w.edit('collection', job!.recordId, { day: '2031-06-14' });
        const saved = await w.edit(LINE, line, { stops_on: J15 });
        assert.deepEqual(saved.read, [
          'Collection “L3” is on 14 June 2031, not on 12 June 2031, so it stays there (Line “L3”). Change its day on its own page.',
        ]);
        const gone = await w.edit(LINE, line, { stops_on: null });
        assert.ok(gone.read[0]!.includes('is called off'), gone.read[0]);
        assert.deepEqual(await w.plan('collection', line), [
          'not_needed 2031-06-14',
        ]);
        const other = await confirmedLine(w, 'L3b', J12);
        const [byHand] = await w.following('collection', other.line);
        await w.move('collection', byHand!.recordId, 'call_off');
        const asked = await w.edit(LINE, other.line, { stops_on: J15 });
        assert.deepEqual(asked.read, [
          'Collection “L3b” was called off, so no Collection is planned for 15 June 2031 (Line “L3b”).',
        ]);
        assert.equal((await w.following('collection', other.line)).length, 1);
      },
    );

    await t.test(
      'H4: a press that changes no follower asks nothing, and one without the yes does nothing',
      async () => {
        const { line } = await confirmedLine(w, 'L4', J12);
        assert.deepEqual(
          (await w.edit(LINE, line, { note: 'Gate 2' })).read,
          [],
        );
        await assert.rejects(
          w.edit(LINE, line, { stops_on: J15 }, { yes: 'none' }),
          (error: unknown) =>
            error instanceof RecordFollowsReview &&
            !error.changed &&
            error.sentences.length === 2,
        );
        await assert.rejects(
          w.edit(LINE, line, { stops_on: J15 }, { yes: 'f'.repeat(64) }),
          (error: unknown) =>
            error instanceof RecordFollowsReview && error.changed,
        );
        await assert.rejects(
          w.edit(
            LINE,
            line,
            { stops_on: J15 },
            { yes: 'none', channel: 'AGENT' },
          ),
          (error: unknown) =>
            error instanceof RecordFollowsRefusal &&
            error.sentence.startsWith(
              'Nothing was saved. This would also change',
            ),
        );
        assert.deepEqual(await w.plan('collection', line), [`planned ${J12}`]);
        const stored = await w.stored(LINE, line);
        assert.ok(
          JSON.stringify(stored.values).includes(J12),
          'the line kept its date',
        );
      },
    );

    await t.test(
      'M1: a unit reaches Painting and its assembly is there; back and forth leaves one that stands',
      async () => {
        const unit = await w.add('unit', { name: 'U1' });
        const painted = await w.move('unit', unit.recordId, 'paint');
        assert.deepEqual(painted.read, ['Assembly is planned (Unit “U1”).']);
        const cut = await w.move('unit', unit.recordId, 'cut_again');
        assert.deepEqual(cut.read, [
          'Assembly “U1” is called off (Unit “U1”).',
        ]);
        await w.move('unit', unit.recordId, 'paint');
        const all = await w.plan('assembly', unit.recordId);
        assert.deepEqual([...all].sort(), ['not_needed null', 'planned null']);
      },
    );

    await t.test(
      'R1: a repair that is agreed has its test planned; nothing before that',
      async () => {
        const repair = await w.add('repair', { name: 'R1', promised: J12 });
        assert.deepEqual(repair.read, []);
        const agreed = await w.move('repair', repair.recordId, 'agree');
        assert.deepEqual(agreed.read, [
          'Test for 12 June 2031 is planned (Repair “R1”).',
        ]);
        assert.deepEqual(await w.plan('test', repair.recordId), [
          `planned ${J12}`,
        ]);
      },
    );

    await t.test(
      'H5: given again while a started one stands, scheduled still follows, one made by hand is the one',
      async () => {
        const { line } = await confirmedLine(w, 'L5', J12);
        const [job] = await w.following('collection', line);
        await w.move('collection', job!.recordId, 'schedule');
        const moved = await w.edit(LINE, line, { stops_on: J15 });
        assert.ok(
          moved.read[0]!.includes('moves from 12 June 2031 to 15 June 2031'),
          moved.read[0],
        );
        assert.deepEqual(await w.plan('collection', line), [
          `scheduled ${J15}`,
        ]);
        await w.move('collection', job!.recordId, 'start');
        await w.edit(LINE, line, { stops_on: null });
        const again = await w.edit(LINE, line, { stops_on: '2031-06-20' });
        assert.deepEqual(again.read, [
          'Collection “L5” is started already, so it stays as it is, on 15 June 2031 (Line “L5”).',
        ]);
        assert.deepEqual(await w.plan('collection', line), [
          `under_way ${J15}`,
        ]);
        // Called off from Scheduled by the action for that stage.
        const other = await confirmedLine(w, 'L5b', J12);
        const [two] = await w.following('collection', other.line);
        await w.move('collection', two!.recordId, 'schedule');
        await w.edit(LINE, other.line, { stops_on: null });
        assert.deepEqual(await w.plan('collection', other.line), [
          `not_needed ${J12}`,
        ]);
        const third = await confirmedLine(w, 'L5c');
        const hand = await w.add(
          'collection',
          { name: 'By hand' },
          { line: third.line },
        );
        const given = await w.edit(LINE, third.line, { stops_on: J12 });
        assert.deepEqual(given.read.slice(0, 1), [
          'Collection “By hand” moves to 12 June 2031 (Line “L5c”).',
        ]);
        assert.deepEqual(
          (await w.following('collection', third.line)).map(
            (one) => one.recordId,
          ),
          [hand.recordId],
        );
      },
    );
  });
});
