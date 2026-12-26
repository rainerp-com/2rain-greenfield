// postgres-suite: postgres-624 (estimate 200 s)
/**
 * MADE-UNIT-1: a kind of record that came with the choice is gone after a roll
 * back. The undo of a finish that made one is refused, because nobody could
 * archive it; with the kind back, both go together. Also: a kind that is not
 * booked and is no stock of its own, a tool with its own number.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftOpenedRecord,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import { finishSteps, FINISHED, IDS } from '../helpers/finish-world.js';
import { unitsBase, unitsSteps } from '../helpers/made-unit-world.js';
import {
  changed,
  entity,
  field,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { normalized } from '../helpers/three-in-one-setup.js';

const TOOL = 'custom_tool';

test(
  'MADE-UNIT-1: a kind that is gone keeps its piece in stock',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'made-unit-gone',
      async ({ connection, pool }) => {
        const base = unitsBase();
        const kind = [
          {
            kind: 'addRecordType',
            label: 'Tool',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Tag', type: 'text', required: true }],
          },
          {
            kind: 'addLink',
            entity: entity(TOOL),
            label: 'Finish',
            target: entity(FINISHED),
          },
        ];
        const choice = draftOpenedRecord(
          openedRecordTargets(
            normalized(changed(base, { kind: 'changeSet', patches: kind })),
          ),
          IDS.finish,
          {
            record: entity(TOOL),
            link: relation(`${TOOL}_finish`),
            copies: [
              {
                to: field(`${TOOL}_tag`),
                from: field(`${FINISHED}_lines_lot_or_serial_number`),
              },
            ],
          },
        );
        const change = { kind: 'changeSet', patches: [...kind, choice] };
        const w = await unitsSteps(
          await finishSteps(
            await partForRecordService(
              base,
              change,
              'made-unit-gone',
              connection,
              pool,
            ),
            pool,
          ),
          pool,
        );
        try {
          const saw = await w.byUnit('SAW');
          const finish = await w.piece(
            await w.job('Job', saw, '1'),
            saw,
            'T-1',
          );
          await w.putIn(finish);
          const tools = async () =>
            (await w.world.list('northstar.app:query.custom_tool_list')).map(
              ({ values }) => values[field(`${TOOL}_tag`)],
            );
          assert.deepEqual(await tools(), ['T-1']);

          assert.equal((await w.service.rollback()).status, 'rolledBack');
          const undo = await w.undone(finish, '1');
          const gone =
            /a record was made of this piece, of a kind this application no longer has\. Bring that kind back first\./u;
          await assert.rejects(w.review(IDS.undoFinish, undo), gone);
          await assert.rejects(w.takeOut(undo), gone);
          assert.deepEqual(await w.held(saw), ['1', '80.00']);

          await w.publish(change);
          assert.deepEqual(await tools(), ['T-1']);
          await w.takeOut(undo);
          assert.deepEqual(await tools(), []);
          assert.deepEqual(await w.held(saw), ['0', '0.00']);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
