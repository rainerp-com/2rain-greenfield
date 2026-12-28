// postgres-suite: postgres-847 (estimate 120 s)
/**
 * SCAN-1 in Chromium: the code of one unit is that unit. Its number goes along
 * to the line: into the box a line has for it, and where there is none that is
 * said. The same unit is on a list once; a batch is counted on. On a record type
 * nobody here has heard of, by a scan on its form and by a button on its page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  FINISHED,
  finishDesign,
  finishSteps,
} from '../helpers/finish-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { numbersManySteps } from '../helpers/numbers-many-world.js';
import {
  changed,
  entity,
  ns,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { buttonOn } from '../helpers/scan-buttons.js';

const BASKETS = 'custom_baskets';
const design = (): Json => {
  const own = [
    {
      kind: 'addRecordType',
      label: 'Baskets',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: entity(BASKETS),
      label: 'Lent',
      fields: [
        { label: 'Note', type: 'text' },
        { label: 'How many', type: 'decimal', scale: 0 },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(`${BASKETS}_lines`),
      target: entity('item'),
      label: 'Thing',
    },
    { kind: 'declareRecordCodes', entity: entity('item'), codes: 'addAndMake' },
  ].reduce<Json>((release, patch) => changed(release, patch), finishDesign());
  return changed(
    own,
    buttonOn(own, {
      page: `${ns}surface.${BASKETS}_detail`,
      act: 'countLine',
      label: 'Lend one',
      scanned: 'what',
    }),
  );
};

test(
  'the code of one unit is that unit, once; a batch is counted on',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-units-clicks',
      async ({ connection, pool }) => {
        const w = await numbersManySteps(
          await finishSteps(
            await partForRecordService(
              design(),
              undefined,
              'scan-units-clicks',
              connection,
              pool,
            ),
            pool,
          ),
          pool,
        );
        const { page, close } = await clicksOn(w.origin);
        page.setDefaultTimeout(30_000);
        try {
          const drill = await w.followed('DRILL', 'unit');
          const oil = await w.followed('OIL', 'batch');
          const coded = (
            recordId: string,
            code: string,
            trackingNumber?: string,
          ) =>
            w.runtime.entry.run(w.manager, (view) =>
              w.runtime.recordCodes.add(
                view,
                COMPANY,
                {
                  entityId: entity('item'),
                  recordId,
                  ...(trackingNumber && { trackingNumber }),
                },
                code,
              ),
            );
          await coded(drill, 'LABEL-7', 'D-7');
          await coded(drill, 'LABEL-8', 'D-8');
          await coded(drill, 'ANY-DRILL');
          await coded(oil, 'CAN-1', 'O-1');
          await coded(oil, 'CAN-2', 'O-2');

          /** Scans and reads what is said of it, on the page or by the page. */
          const scan = async (code: string, words: RegExp) => {
            await page.keyboard.type(code);
            await page.keyboard.press('Enter');
            const told = page
              .locator('[data-scan-did], [data-scan-said]')
              .filter({ hasText: words })
              .first();
            await told
              .waitFor()
              .catch(async () =>
                assert.fail(
                  `${code}: ${(await page.locator('[data-scan-did], [data-scan-said]').allInnerTexts()).join(' / ')}`,
                ),
              );
          };
          const form = (of: string) =>
            page.goto(
              `${w.origin}/?surface=${ns}surface.${of}_form&${ns}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          /** What each line has in these boxes, by the end of their names. */
          const lines = (...boxes: readonly string[]) =>
            page
              .locator('tr[data-draft-line]')
              .evaluateAll(
                (all, ends) =>
                  all.map((row) =>
                    ends.map(
                      (end) =>
                        [...row.querySelectorAll('input')].find(({ name }) =>
                          name.endsWith(end),
                        )?.value ?? '-',
                    ),
                  ),
                boxes,
              );

          await t.test(
            'lines without a box for the number: each unit once, and that is said',
            async () => {
              await form(BASKETS);
              await scan('LABEL-7', /D-7: line 1, How many 1, added/u);
              assert.match(
                await page.locator('[data-scan-did]').innerText(),
                /no box for the number D-7, so it is kept nowhere/u,
              );
              await scan('LABEL-7', /D-7 is on this list already, on line 1/u);
              assert.deepEqual(await lines('_how_many'), [['1']]);
              await scan('LABEL-8', /D-8: line 1, How many 2/u);
              await scan('LABEL-7', /D-7 is on this list already/u);
              await scan('ANY-DRILL', /DRILL.*: line 1, How many 3/u);
              await scan('CAN-1', /O-1: line 2, How many 1/u);
              await scan('CAN-1', /O-1: line 2, How many 2/u);
              assert.deepEqual(await lines('_how_many'), [['3'], ['2']]);
              // Taken back, a unit may come again.
              await form(BASKETS);
              await scan('LABEL-7', /D-7: line 1, How many 1/u);
              await scan('LABEL-8', /D-8: line 1, How many 2/u);
              await page.getByRole('button', { name: 'Undo' }).click();
              await page
                .locator('[data-scan-did]', { hasText: 'taken back' })
                .waitFor();
              await scan('LABEL-8', /D-8: line 1, How many 2/u);
            },
          );

          await t.test(
            'by a button of the page: the number goes along to the form',
            async () => {
              const { recordId } = await w.world.create(BASKETS, {
                name: 'Garden basket',
              });
              await page.goto(
                `${w.origin}/?surface=${ns}surface.${BASKETS}_detail&record=${recordId}&${ns}parameter.${BASKETS}_get_legal_entity_scope=${COMPANY}`,
              );
              await scan('LABEL-7', /D-7: line 1, How many 1/u);
              assert.match(page.url(), /count=/u);
              await scan('LABEL-7', /D-7 is on this list already/u);
              assert.deepEqual(await lines('_how_many'), [['1']]);
            },
          );

          await t.test(
            'lines with a box for the number: a line for each, filled',
            async () => {
              await form(FINISHED);
              const boxes = ['_lot_or_serial_number', '_quantity'] as const;
              await scan('LABEL-7', /D-7: line 1, Quantity 1, added/u);
              await scan('LABEL-7', /D-7 is on this list already, on line 1/u);
              await scan('LABEL-8', /D-8: line 2, Quantity 1, added/u);
              await scan('CAN-1', /O-1: line 3, Quantity 1, added/u);
              await scan('CAN-1', /O-1: line 3, Quantity 2/u);
              await scan('CAN-2', /O-2: line 4, Quantity 1, added/u);
              assert.deepEqual(await lines(...boxes), [
                ['D-7', '1'],
                ['D-8', '1'],
                ['O-1', '2'],
                ['O-2', '1'],
              ]);
              // The code of the thing itself names no unit, so none is made up.
              await scan(
                'ANY-DRILL',
                /by its own number\. It was not counted/u,
              );
              assert.equal((await lines(...boxes)).length, 4);
            },
          );
        } finally {
          await close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
