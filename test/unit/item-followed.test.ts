/**
 * PARTS-2-FOLLOWED: what a company answers when it is asked how it follows an
 * item. Until today's items are carried over the box "Tracking" says it, in
 * every design; an answer nobody knows, or none at all, is never "counted".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  itemFollowed,
  numberBack,
  numbersKnown,
  recordedBefore,
  trackingBox,
} from '../../packages/postgres-provider/src/item-followed.js';
import { projectionPayload } from '../compiler/helpers.js';
import { enteredUnitsApplication } from '../helpers/entered-units-fixture.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { compileRental } from '../helpers/line-totals-fixture.js';

const ITEM = '11111111-1111-4111-8111-111111111111';
const COMPANY = '22222222-2222-4222-8222-222222222222';
type Told = Partial<{
  answer: string | null;
  carried: boolean;
  stood: string | null;
  first: string | null;
  since: string | null;
}>;
const asks = (told: readonly (Told & { item?: string })[]) => {
  const sent: unknown[][] = [];
  return {
    sent,
    query: (_text: string, values: unknown[]) => {
      sent.push(values);
      return Promise.resolve({
        rows: told.map((one) => ({
          item: ITEM,
          answer: null,
          carried: false,
          stood: null,
          first: null,
          since: null,
          ...one,
        })),
      });
    },
  };
};
const followed = async (storage: StorageTargetPayloadV1, told: Told) => {
  const client = asks([told]);
  const of = await itemFollowed(client as never, storage, COMPANY, [ITEM]);
  assert.equal(client.sent.length, 1, 'one question');
  return of(ITEM);
};

/** Every design the tests of stock stand on. */
const designs = async (): Promise<[string, StorageTargetPayloadV1][]> => {
  const { authored, bindings } = enteredUnitsApplication();
  const compiled = compileRental(authored as never, bindings);
  assert.ok(compiled.status === 'compiled');
  return [
    ['the built-in one', await governedStorageTarget()],
    [
      'one with units of its own',
      projectionPayload<StorageTargetPayloadV1>(
        compiled,
        'northstar.compiler:projection-family.storage-target',
      ),
    ],
  ];
};

test('PARTS-2-FOLLOWED: for everybody of today the answer is what the box says, in every design', async () => {
  for (const [design, storage] of await designs()) {
    const box = trackingBox(storage);
    assert.ok(box, design);
    const option = (word: string) =>
      `${box.fieldId.replace(':field.', ':option.')}_${word}`;
    for (const [stood, mode] of [
      [null, 'none'],
      [option('none'), 'none'],
      [option('batch'), 'batch'],
      [option('unit'), 'unit'],
    ] as const)
      assert.deepEqual(
        await followed(storage, { stood }),
        { mode, firstDay: null, since: null },
        `${design}: ${String(stood)}`,
      );
    // Carried over, the box answers nothing any more; the rows do.
    assert.equal(
      (await followed(storage, { stood: option('batch'), carried: true })).mode,
      'none',
    );
    for (const [answer, mode] of [
      ['none', 'none'],
      ['batch', 'batch'],
      ['number', 'unit'],
    ] as const)
      assert.equal(
        (await followed(storage, { answer, stood: option('batch') })).mode,
        mode,
      );
  }
});

test('PARTS-2-FOLLOWED: no answer, or one nobody knows, is a mistake and never "counted"', async () => {
  const storage = await governedStorageTarget();
  await assert.rejects(followed(storage, { answer: 'by smell' }), /by smell/u);
  const of = await itemFollowed(asks([]) as never, storage, COMPANY, [ITEM]);
  assert.throws(() => of(ITEM), /nobody said/u);
  const other = await itemFollowed(asks([{}]) as never, storage, COMPANY, [
    ITEM,
  ]);
  assert.throws(() => other(COMPANY), /nobody said/u);
  assert.equal(other(null).mode, 'none', 'a line without an item');
});

test('PARTS-2-FOLLOWED: a design from before lot and serial numbers asks nothing', async () => {
  const now = await governedStorageTarget();
  const before: StorageTargetPayloadV1 = {
    ...now,
    entities: now.entities.map((entity) => ({
      ...entity,
      columns: entity.columns.filter(
        ({ canonicalFieldId }) =>
          !canonicalFieldId.endsWith(':field.item_tracking'),
      ),
    })),
  };
  assert.equal(numbersKnown(before), false);
  const client = asks([]);
  const of = await itemFollowed(client as never, before, COMPANY, [ITEM]);
  assert.equal(of(ITEM).mode, 'none');
  assert.equal(client.sent.length, 0);
});

test('PARTS-2-FOLLOWED: what comes back is what went, but across a beginning or an end', () => {
  const since = '2027-01-04T09:30:00.123456Z';
  const [before, after] = [
    '2027-01-04T09:30:00.123Z',
    '2027-01-04T09:30:00.124Z',
  ];
  const now = (mode: 'none' | 'batch' | 'unit', at: string | null = since) => ({
    mode,
    firstDay: at && '2027-01-04',
    since: at,
  });
  const went = (recorded: string, number: string | null) => ({
    recorded,
    number,
  });
  // Nothing ever began here: always as it went.
  assert.deepEqual(numberBack(now('batch', null), went(before, 'L-1'), 'L-2'), {
    number: 'L-1',
  });
  assert.deepEqual(numberBack(now('batch'), went(after, 'L-1'), 'L-2'), {
    number: 'L-1',
  });
  assert.equal(numberBack(now('batch'), went(before, null), null), 'asks');
  assert.deepEqual(numberBack(now('unit'), went(before, null), 'S-1'), {
    number: 'S-1',
  });
  assert.deepEqual(numberBack(now('none'), went(before, 'L-1'), null), {
    number: null,
  });
  assert.equal(recordedBefore(since, since), true);
  assert.equal(recordedBefore('2027-01-04T09:30:00Z', since), true);
  assert.equal(recordedBefore(after, null), false);
});
