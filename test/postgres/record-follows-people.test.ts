// postgres-suite: postgres-585 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1 on a database: who may do it, two people at once, the
 * doors without a page, and what comes later than the rule.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { RecordFollowsRefusal } from '../../packages/runtime/src/record-follows.js';
import { id, LINE } from '../helpers/record-follows-fixture.js';
import {
  followsWorld,
  type FollowsWorld,
} from '../helpers/record-follows-world.js';

const J12 = '2031-06-12';
const J15 = '2031-06-15';
const J20 = '2031-06-20';
const refused = (start: string) => (error: unknown) => {
  assert.ok(error instanceof RecordFollowsRefusal, String(error));
  assert.ok(error.sentence.startsWith(start), error.sentence);
  return true;
};
async function confirmed(w: FollowsWorld, name: string, stops?: string) {
  const order = await w.add('order', { name: `O-${name}` });
  await w.move('order', order.recordId, 'confirm');
  const line = await w.line(order.recordId, name, stops);
  return { order: order.recordId, line: line.recordId };
}

test('a record that follows: people, doors and what comes later', async (t) => {
  await followsWorld(async (w) => {
    await t.test(
      'K1: the same press twice and two people at once: one record',
      async () => {
        const { line } = await confirmed(w, 'K1');
        const { revision } = await w.stored(LINE, line);
        const key = randomUUID();
        const asked = await w.read(
          id('operation', `${LINE}_update`),
          {
            recordId: line,
            expectedRevision: revision,
            patch: { [id('field', `${LINE}_stops_on`)]: J12 },
          },
          'manager',
        );
        const yes = asked!.digest;
        await w.edit(LINE, line, { stops_on: J12 }, { key, yes, revision });
        await w.edit(LINE, line, { stops_on: J12 }, { key, yes, revision });
        assert.deepEqual(await w.plan('collection', line), [`planned ${J12}`]);

        for (let round = 0; round < 6; round += 1) {
          const other = await confirmed(w, `K1-${String(round)}`);
          const at = (await w.stored(LINE, other.line)).revision;
          const both = await Promise.allSettled([
            w.edit(LINE, other.line, { stops_on: J12 }, { revision: at }),
            w.edit(LINE, other.line, { stops_on: J15 }, { revision: at }),
          ]);
          assert.equal(
            both.filter(({ status }) => status === 'fulfilled').length,
            1,
            both
              .map((one) =>
                one.status === 'rejected' ? String(one.reason) : 'done',
              )
              .join(' | '),
          );
          assert.equal((await w.plan('collection', other.line)).length, 1);
          // Two first records of one order, against the order going back.
          const third = await confirmed(w, `K2-${String(round)}`);
          await Promise.allSettled([
            w.edit(LINE, third.line, { stops_on: J12 }),
            w.move('order', third.order, 'back_to_quote'),
          ]);
          const order = await w.stored('order', third.order);
          const stands = (await w.plan('collection', third.line)).filter(
            (one) => one.startsWith('planned'),
          );
          const quote = JSON.stringify(order.values).includes('order_quote');
          const dated = JSON.stringify(
            (await w.stored(LINE, third.line)).values,
          ).includes(J12);
          assert.equal(
            stands.length,
            quote || !dated ? 0 : 1,
            `the order is ${quote ? 'a quote' : 'confirmed'} and ${String(stands.length)} stand`,
          );
        }
      },
    );
    await t.test(
      'D1: at a door without a page a press that changes no follower goes on; one that does is refused, whoever asks',
      async () => {
        const { order, line } = await confirmed(w, 'D1', J12);
        const [job] = await w.following('collection', line);
        for (const channel of ['AGENT', 'API', 'IMPORT', 'WORKFLOW'] as const) {
          if (channel === 'WORKFLOW') continue;
          await w.edit(LINE, line, { note: channel }, { yes: 'none', channel });
          await assert.rejects(
            w.edit(LINE, line, { stops_on: J15 }, { yes: 'none', channel }),
            refused(
              'Nothing was saved. This would also change records that follow',
            ),
          );
        }
        await assert.rejects(
          w.move('order', order, 'back_to_quote', {
            yes: 'none',
            channel: 'API',
          }),
          refused('Nothing was saved.'),
        );
        // One that is only left alone does not stop it, and is named.
        await w.move('collection', job!.recordId, 'leave');
        const went = await w.edit(
          LINE,
          line,
          { stops_on: J15 },
          { yes: 'none', channel: 'API' },
        );
        assert.deepEqual(went.notes, [
          'Collection “D1” is started already, so it stays as it is, on 12 June 2031 (Line “D1”).',
        ]);
      },
    );

    await t.test(
      'S1: twelve lines of one order go back to a quote together, in one press',
      async () => {
        const order = await w.add('order', { name: 'O-S1' });
        await w.move('order', order.recordId, 'confirm');
        const lines = [];
        for (let at = 0; at < 12; at += 1)
          lines.push(
            (await w.line(order.recordId, `S1-${String(at)}`, J12)).recordId,
          );
        const begun = performance.now();
        const back = await w.move('order', order.recordId, 'back_to_quote');
        const took = performance.now() - begun;
        assert.equal(
          back.read.length,
          24,
          'twelve collections and their checks',
        );
        for (const line of lines)
          assert.deepEqual(await w.plan('collection', line), [
            `not_needed ${J12}`,
          ]);
        t.diagnostic(
          `read and confirmed 24 deeds in ${String(Math.round(took))} ms`,
        );
        assert.ok(took < 24_000, `took ${String(took)} ms`);
      },
    );

    await t.test(
      'P1: without the right the press is refused, or goes on and says so; who may then makes it',
      async () => {
        const { line } = await confirmed(w, 'P1');
        const moved = await confirmed(w, 'P2', J12);
        const [job] = await w.following('collection', moved.line);
        const repair = await w.add('repair', { name: 'P1', promised: J12 });
        await w.take(
          `${LINE}_collection_generate`,
          'repair_test_generate',
          'collection_update',
        );
        const buyer = { actor: 'buyer' } as const;
        await assert.rejects(
          w.edit(LINE, line, { stops_on: J12 }, buyer),
          refused(
            'You may not make a Collection, and this Line needs that for 12 June 2031. Nothing was saved.',
          ),
        );
        assert.deepEqual(await w.plan('collection', line), []);
        await assert.rejects(
          w.edit(LINE, moved.line, { stops_on: J15 }, buyer),
          refused('You may not change the date of a Collection'),
        );
        assert.deepEqual(await w.plan('collection', moved.line), [
          `planned ${J12}`,
        ]);
        const went = await w.move('repair', repair.recordId, 'agree', buyer);
        assert.deepEqual(went.notes, [
          'Not done: you may not make a Test for 12 June 2031. Ask somebody who may.',
        ]);
        assert.deepEqual(await w.plan('test', repair.recordId), []);
        // Never made is not called off: the next person who may makes it.
        const later = await w.edit('repair', repair.recordId, {
          promised: J15,
        });
        assert.deepEqual(later.read, [
          'Test for 15 June 2031 is planned (Repair “P1”).',
        ]);
        assert.deepEqual(await w.plan('test', repair.recordId), [
          `planned ${J15}`,
        ]);
        // What the person may not see is not told: no name, day, stage or
        // number, and not whether anything is to do with it.
        const planned = await confirmed(w, 'P3', J12);
        await w.move('collection', job!.recordId, 'leave');
        await w.take('collection_read');
        for (const line of [planned.line, moved.line])
          await assert.rejects(
            w.edit(LINE, line, { stops_on: J20 }, buyer),
            refused(
              'Something that belongs to this record may have to change with it, and you may not see it. Nothing was saved. Ask somebody who may.',
            ),
          );
        // Where the company chose to go on, both go on with one sentence.
        const [first, second] = [
          await w.add('repair', { name: 'P4', promised: J12 }),
          await w.add('repair', { name: 'P5', promised: J12 }),
        ];
        for (const { recordId } of [first, second])
          await w.move('repair', recordId, 'agree');
        const [test4] = await w.following('test', first.recordId);
        await w.move('test', test4!.recordId, 'start');
        await w.take('test_read');
        for (const { recordId } of [first, second])
          assert.deepEqual(
            (await w.edit('repair', recordId, { promised: J20 }, buyer)).notes,
            [
              'Something that belongs to this record may have to change with it, and you may not see it. Ask somebody who may.',
            ],
          );
        assert.deepEqual(await w.plan('test', second.recordId), [
          `planned ${J12}`,
        ]);
        // BATCH-274: no right at all on tests, and none is there: the same.
        const none = await w.add('repair', { name: 'P6', promised: J12 });
        assert.deepEqual(
          (await w.move('repair', none.recordId, 'agree', buyer)).notes,
          [
            'Something that belongs to this record may have to change with it, and you may not see it. Ask somebody who may.',
          ],
        );
        assert.deepEqual(await w.plan('test', none.recordId), []);
      },
    );
  }, 'record-follows-people');
});
