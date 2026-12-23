import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { staffHousekeeping } from '../../apps/api/src/staff-housekeeping.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
} from '../../packages/customization/src/index.js';
import {
  closeStoppedByReversals,
  reversalStopsClose,
} from '../../apps/web/src/journal-reversal.js';

const NS = 'northstar.app:';

test('no housekeeping runs unless it is named, and only known names are taken', () => {
  for (const absent of [undefined, '', '  '])
    assert.deepEqual(staffHousekeeping(absent), []);
  assert.deepEqual(staffHousekeeping(' reversals, discussionNotices '), [
    'reversals',
    'discussionNotices',
  ]);
  for (const wrong of [
    'all',
    'on',
    'reversal',
    'reversals,',
    'reversals,reversals',
    'Bookings',
    'bookingBacklog',
  ])
    assert.throws(() => staffHousekeeping(wrong), /STAFF_WORKER_HOUSEKEEPING/u);
});

// Who can meet a due reversal: the first record type that collects costs gives
// the journal its review card, but no page offers the Reverse on date yet.
test('a ready form gives the journal its review card; no page offers Reverse on', () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as { operations: { operationId: string }[]; surfaces: unknown[] };
  const drafted = draftLinkedDocument(
    base,
    NS + 'entity.location',
    'Jobs',
    'exactDecimal',
    {
      linesLabel: 'Parts',
      valueLabel: 'Quantity',
      stock: 'demandAndTakeWithCost',
      reference: { label: 'Product', target: NS + 'entity.item' },
    },
  );
  assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
  const applied = applyCustomizationPatches(base, [drafted.change]);
  assert.ok(applied.status === 'applied');
  const authored = applied.authored as unknown as typeof base;
  const post = authored.operations.find(
    ({ operationId }) =>
      operationId === NS + 'operation.bookkeeping_draft_post',
  ) as { documentPosting?: { costObject?: unknown } } | undefined;
  assert.ok(post?.documentPosting?.costObject);
  assert.doesNotMatch(
    JSON.stringify(authored.surfaces),
    /field\.bookkeeping_draft_reverse_on/u,
  );
});

test('the refused close says what to do also when the journals cannot be read', async () => {
  assert.ok(reversalStopsClose(new Error('ledger.closeReversalDue: 2')));
  assert.ok(!reversalStopsClose(new Error('ledger.closeNotForward')));
  const read = (total: number) => ({
    ofJournal: () => Promise.resolve(null),
    due: () =>
      total < 0
        ? Promise.reject(new Error('ledger.readUnavailable'))
        : Promise.resolve({
            total,
            journals: [
              {
                entryNumber: 7,
                reverseOn: '2026-01-31',
                entityId: 'a',
                recordId: 'b',
              },
            ],
          }),
  });
  const words = (total: number) =>
    closeStoppedByReversals(
      {} as never,
      read(total),
      'company',
      '2026-01-31',
      () => null,
    );
  assert.match(
    await words(3),
    /<li>Journal entry 7, to be reversed on 2026-01-31<\/li><\/ul><p>And 2 more\./u,
  );
  const unread = await words(-1);
  assert.match(unread, /The books were not closed\. A journal was to be/u);
  assert.match(unread, /choose Review the reversal/u);
  assert.doesNotMatch(unread, /<ul>/u);
});
