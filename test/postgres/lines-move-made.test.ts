// postgres-suite: postgres-677 (estimate 120 s)
/**
 * LINES-MOVE-1 on PostgreSQL: a record that a button made keeps its source
 * while lines that left it stand on another one, so nothing is made twice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DELIVERY,
  GOODS,
  linesMadeRelease,
  MAKE,
  MOVE_GOODS,
  STAGE,
  UNDO,
  WO,
} from '../helpers/lines-move-fixture.js';
import { linesMoveWorld } from '../helpers/lines-move-world.js';
import { id } from '../helpers/record-follows-fixture.js';

test('what a button made is not made again while its lines stand elsewhere', (t) =>
  linesMoveWorld(
    async (w) => {
      const customer = await w.customer('Harbour Works');
      const unit = (await w.add('unit', { name: 'Pump 7' })).recordId;
      /** A stage of work with 5 tasks, and the work order its button made. */
      const made = async (name: string) => {
        const { recordId } = await w.add(STAGE, { name }, { customer, unit });
        for (const n of [1, 2, 3, 4, 5])
          await w.add(
            `${STAGE}_lines`,
            { line_number: String(n), task: `Job ${String(n)}`, cost: '10' },
            { parent: recordId },
          );
        await press(recordId);
        const order = (await w.rows(WO, recordId))[0]!.recordId;
        const lines = (await w.offer(order)).lines.map((one) => one.id);
        return { stage: recordId, order, lines };
      };
      const press = async (recordId: string) =>
        w.press(MAKE, {
          recordId,
          expectedRevision: (await w.stored(STAGE, recordId)).revision,
        });
      const count = async (stage: string) =>
        (await w.rows(WO, stage)).filter(
          ({ values }) => !JSON.stringify(values).includes('_cancelled'),
        ).length;

      await t.test(
        'cancelled with 2 of its 5 tasks elsewhere: the button makes none',
        async () => {
          const one = await made('Gate');
          assert.equal(
            await w.moveLines(one.order, {
              lines: one.lines.slice(3),
              into: 'new',
              name: 'Gate, painting',
            }),
            'Moved: 2 lines to Gate, painting.',
          );
          await w.move(WO, one.order, 'cancel');
          await assert.rejects(
            press(one.stage),
            /already raised one/u,
            'the same work was made twice',
          );
          assert.equal(await count(one.stage), 0);
          // The two come back: then the cancelled one makes room, as ever.
          const [away] = (await w.rows(WO, customer)).filter(({ values }) =>
            JSON.stringify(values).includes('Gate, painting'),
          );
          await w.move(WO, away!.recordId, 'cancel');
          await press(one.stage);
          assert.equal(await count(one.stage), 1);
        },
      );
      await t.test(
        'the undo of the press names the record its lines are on',
        async () => {
          const one = await made('Rail');
          await w.moveLines(one.order, {
            lines: one.lines.slice(3),
            into: 'new',
            name: 'Rail, painting',
          });
          const { revision } = await w.stored(STAGE, one.stage);
          const shown = await w.as('manager', (view) =>
            w.app.runtime.operationGateway.previewTaskStep(view, UNDO, {
              recordId: one.stage,
              expectedRevision: revision,
              company: w.company,
            }),
          );
          assert.equal(
            shown?.kind,
            'refused',
            'an undo left lines behind on another record',
          );
          assert.match(
            shown.message,
            /Work order “Rail” has lines that are on Work order “Rail, painting” now\./u,
          );
          assert.equal(await count(one.stage), 1);
        },
      );
      await t.test(
        'without a move, cancelled makes room as before',
        async () => {
          const one = await made('Step');
          await w.move(WO, one.order, 'cancel');
          await press(one.stage);
          assert.equal(await count(one.stage), 1);
        },
      );
      await t.test(
        'worked out with a value of its record: 108.00 is not left as 120.00',
        async () => {
          const at = { type: DELIVERY, operationId: MOVE_GOODS };
          const make = async (name: string, charged: string) => {
            const { recordId } = await w.add(
              DELIVERY,
              { name, part_charged: charged },
              { customer },
            );
            const line = await w.add(
              GOODS,
              { line_number: '1', goods: 'Bolts', price: '120' },
              { parent: recordId },
            );
            return { recordId, line: line.recordId };
          };
          const amount = async (line: string) =>
            Number(
              (await w.stored(GOODS, line)).values[
                id('field', `${GOODS}_amount`)
              ],
            ).toFixed(2);
          const [ninety, full, same] = [
            await make('D-90', '0.9'),
            await make('D-100', '1'),
            await make('D-91', '0.9'),
          ];
          assert.equal(await amount(ninety.line), '108.00');
          assert.match(
            await w.moveLines(
              ninety.recordId,
              { lines: [ninety.line], into: full.recordId },
              at,
            ),
            /not open for these lines\. .*whatever else both must have alike/u,
            'a line kept an amount that its new record does not give',
          );
          assert.equal(
            await w.moveLines(
              ninety.recordId,
              { lines: [ninety.line], into: same.recordId },
              at,
            ),
            'Moved: 1 line to D-91.',
          );
          assert.equal(await amount(ninety.line), '108.00');
        },
      );
    },
    'lines-move-made',
    linesMadeRelease(),
  ));
