// postgres-suite: postgres-492 (estimate 420 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: from which step lines wait is the
 * company's own word. A business that holds when a job is opened: its drafts
 * wait for nothing until its owner says so in Customize, and a person can let
 * go what was held of free stock at any step. A quote takes no stock.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  JOB,
  orderingChange,
  waitsChange,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

const said = async (work: Promise<unknown>) => {
  try {
    await work;
    return 'done';
  } catch (error) {
    return String((error as Error).message);
  }
};

test(
  'WAITING-STOCK-1: lines wait from the step the company says',
  { timeout: 900_000 },
  async (t) => {
    const base = withoutOrderingFor(true);
    await withEphemeralPostgres(
      'waiting-stock-steps',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          base,
          orderingChange(base),
          'waiting-stock-steps',
          connection,
          pool,
        );
        const s = waitingSteps(w);
        const { bring, held } = s;
        try {
          await t.test('nothing said: a draft waits for nothing', async () => {
            const pump = await w.item('PUMP');
            const quote = await w.job('Quote of March', [[pump, '3']], true);
            await bring(pump, '3');
            assert.deepEqual(
              await held(quote),
              [0],
              'a draft took stock though the company holds at Open',
            );
            const agreed = await w.job('Agreed in June', [[pump, '3']]);
            assert.deepEqual(await held(quote, agreed), [0, 3]);
            await w.move(JOB, agreed.recordId, 'cancel');
            assert.deepEqual(
              await held(quote),
              [0],
              'a draft took what a cancelled record let go',
            );
          });

          await t.test('said: from Draft on', async () => {
            await w.publish(waitsChange('Draft'));
            const seal = await w.item('SEAL');
            const k = await w.job('K', [[seal, '4']], true);
            const l = await w.job('L', [[seal, '4']], true);
            await bring(seal, '6');
            assert.deepEqual(await held(k, l), [4, 2]);
            // K is a draft: no move of it lets go, so a person does.
            assert.equal(await w.letGo(k.lines[0]!), 1);
            assert.deepEqual(await held(k, l), [0, 4]);
            assert.match(
              await said(
                w.world.invoke(`${JOB}_archive`, {
                  recordId: l.recordId,
                  expectedRevision: (await w.world.read(JOB, l.recordId))
                    .revision,
                }),
              ),
              /Let them go on its page before archiving it\./u,
              'the refusal names a way that is not there',
            );
            // Opened, L keeps its 4, and a person can still let them go.
            await w.move(JOB, l.recordId, 'open');
            assert.deepEqual(await held(k, l), [0, 4]);
            assert.equal(await w.letGo(l.lines[0]!), 2);
            assert.deepEqual(await held(k, l), [0, 0]);
          });

          await t.test(
            'what a move holds is let go by moves only',
            async () => {
              const belt = await w.item('BELT');
              await bring(belt, '2');
              const j = await w.job('Held by Open', [[belt, '2']]);
              assert.deepEqual(await held(j), [2]);
              assert.match(
                await said(w.letGo(j.lines[0]!)),
                /A hold is released by its own record, not here/u,
                'a hold that a move made was let go on its page',
              );
            },
          );

          await t.test('said: from Open on, and taken back', async () => {
            const cap = await w.item('CAP');
            await w.publish(waitsChange('Open'));
            const draft = await w.job('Still a draft', [[cap, '2']], true);
            await bring(cap, '2');
            assert.deepEqual(await held(draft), [0]);
            await w.publish(waitsChange(null));
            await bring(cap, '2');
            assert.deepEqual(await held(draft), [0]);
            assert.match(
              await said(w.publish(waitsChange('Cancelled'))),
              /Nothing is held for a record at Cancelled/u,
            );
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
