// postgres-suite: postgres-427 (estimate 46 s)
/**
 * CHOICE-MEMORY-1 on PostgreSQL: a file of many rows is one press. A blank cell
 * gets what was chosen before for the same maker and says that nobody checked
 * it; a filled one is a person's choice; and what was chosen before is asked for
 * all rows in one read, not once for each. Pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import {
  CHOSEN,
  FILLED_UNCHECKED,
  NOT_FILLED,
} from '../../packages/canonical-model/src/starting-value.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  PUMP,
  pumpField,
  said,
  shopRelease,
  takesFile,
  withShop,
} from '../helpers/file-import-world.js';

const column = (name: string) => physicalNameFor('column', pumpField(name));
/** Every read of earlier choices; counted from before the first connection. */
let asked = 0;
const { query } = pg.Client.prototype;
pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
  const [first] = args as [string | { text?: string }];
  const text = typeof first === 'string' ? first : (first?.text ?? '');
  if (/AS choice/u.test(text)) asked += 1;
  return Reflect.apply(query, this, args);
} as never;

test('a file of many rows asks once, fills blank cells and says so', () =>
  withShop(
    async (w) => {
      const text = (rows: readonly (readonly string[])[]) =>
        ['Code,Name,Maker,Use', ...rows.map((row) => row.join(','))].join(
          '\r\n',
        );
      const rowsOf = async () =>
        new Map(
          (await w.live(PUMP)).map((row) => [
            String(row[column('code')]),
            [
              row[column('use')] ?? null,
              row[column('use_comes_from')] ?? null,
            ] as const,
          ]),
        );
      const MAKERS = 40;
      const first = await w.bring(
        'custom_pump',
        text(
          Array.from({ length: MAKERS }, (_, at) => [
            `A${String(at)}`,
            'Pump',
            `Maker ${String(at)}`,
            `Use ${String(at)}`,
          ]),
        ),
      );
      assert.match(said(first.html), /40/u);
      assert.deepEqual((await rowsOf()).get('A7'), ['Use 7', CHOSEN]);
      asked = 0;
      await w.bring(
        'custom_pump',
        text([
          ...Array.from({ length: MAKERS }, (_, at) => [
            `B${String(at)}`,
            'Pump',
            `maker ${String(at)}`,
            '',
          ]),
          ['C1', 'Pump', 'Nobody yet', ''],
        ]),
      );
      const rows = await rowsOf();
      for (let at = 0; at < MAKERS; at += 1)
        assert.deepEqual(rows.get(`B${String(at)}`), [
          `Use ${String(at)}`,
          FILLED_UNCHECKED,
        ]);
      assert.deepEqual(rows.get('C1'), [null, NOT_FILLED]);
      // The check tries the rows, and the yes brings them in.
      assert.ok(asked > 0 && asked <= 4, `${String(asked)} reads`);
    },
    shopRelease([
      {
        kind: 'changeSet',
        patches: ['Maker', 'Use'].map((label) => ({
          kind: 'addField',
          entity: PUMP,
          field: { label, type: 'text' },
        })),
      },
      {
        kind: 'declareStartingValue',
        entity: PUMP,
        fieldId: pumpField('use'),
        from: 'chosenBefore',
        same: [pumpField('maker')],
      },
      takesFile(PUMP),
    ]),
  ));
