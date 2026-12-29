import assert from 'node:assert/strict';
import test from 'node:test';
import { staffHousekeeping } from '../../apps/api/src/staff-housekeeping.js';
import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import {
  deliveriesChange,
  purchasesChange,
} from '../helpers/cost-home-designs.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { reversalRefusalWords } from '../../packages/canonical-model/src/reversal-words.js';
import {
  closeStoppedWords,
  journalReversalWords,
  reversalStopsClose,
} from '../../apps/web/src/journal-reversal.js';

const NS = 'northstar.app:';

test('no housekeeping runs unless it is named with the ruling that opened it', () => {
  const none = { jobs: [], acceptsBacklog: false, refused: [] };
  for (const absent of [undefined, '', '  '])
    assert.deepEqual(staffHousekeeping(absent), none);
  assert.deepEqual(
    staffHousekeeping(
      ' reversals@2026-12-23/9, bookings@2026-12-23/8, bookingBacklog ',
    ),
    {
      jobs: [
        { job: 'reversals', rulingDate: '2026-12-23', answer: 9 },
        { job: 'bookings', rulingDate: '2026-12-23', answer: 8 },
      ],
      acceptsBacklog: true,
      refused: [],
    },
  );
  // A known job without its own ruling does not start; the others do.
  for (const unruled of [
    'reversals',
    'reversals@',
    'reversals@2026-12-23',
    'reversals@2026-12-23/8',
    'reversals@2026-02-30/9',
    'reversals@soon/9',
    'reversals@2026-12-23/9@x',
  ]) {
    const asked = staffHousekeeping(
      'discussionNotices@2026-12-23/8,' + unruled,
    );
    assert.deepEqual(
      asked.jobs.map(({ job }) => job),
      ['discussionNotices'],
      unruled + ' was opened without the ruling that opens it',
    );
    assert.deepEqual(
      asked.refused.map(({ work }) => work),
      ['reversals'],
    );
  }
  for (const wrong of [
    'all',
    'on',
    'reversal@2026-12-23/9',
    'reversals@2026-12-23/9,',
    'reversals@2026-12-23/9,reversals@2026-12-23/9',
    'Bookings@2026-12-23/8',
    'bookingBacklog',
    'bookings@2026-12-23/8,bookingBacklog@2026-12-23/8',
    'toString@2026-12-23/9',
  ])
    assert.throws(() => staffHousekeeping(wrong), /STAFF_WORKER_HOUSEKEEPING/u);
});

test('a refused reversal is told in plain words, never by the name of the refusal', () => {
  const told = (reason: string) => reversalRefusalWords(reason);
  assert.match(
    told('ledger.closedBooks: 2026-01-31'),
    /closed through 2026-01-31\. Reopen/u,
  );
  assert.match(
    told('ledger.reversalDeferred: P0001 fixedAsset.sourceCapitalized: x'),
    /Withdraw that asset first/u,
  );
  // ASSET-VOID-GUARD-1: a stored reason may be cut short, so its words are fixed.
  const gone = told(
    'ledger.reversalDeferred: P0001 fixedAsset.sourceDisposed: The cost',
  );
  assert.match(gone, /sold or scrapped.*bookkeeper/u);
  assert.doesNotMatch(gone, /[Ww]ithdraw/u);
  assert.match(told('ledger.reversalDeferred: 40P01 deadlock'), /busy/u);
  for (const reason of [
    'ledger.closedBooks',
    'ledger.controlRoleRefused',
    'ledger.accountUnavailable',
    'ledger.calendarUnavailable',
    'ledger.reversalDeferred: XX000 relation "x" is broken',
    'anything',
  ])
    assert.doesNotMatch(told(reason), /ledger\.|XX000|relation|anything/u);
  const open = {
    state: 'open',
    operationId: 'post',
    entryNumber: 4,
    reverseOn: '2026-01-31',
    due: false,
    byItself: false,
  } as const;
  assert.match(
    journalReversalWords(open).sentences[0]!,
    /to be reversed by hand on 2026-01-31/u,
  );
  assert.match(
    journalReversalWords({ ...open, byItself: true }).sentences[0]!,
    /The system posts the reversal by itself on that day/u,
  );
});

// Who can meet a due reversal: the first record type that collects costs gives
// the journal its review card, but no page offers the Reverse on date yet.
test('a ready form gives the journal its review card; no page offers Reverse on', () => {
  const { authored } = composeSteps([
    { name: 'Purchases', draft: (base) => purchasesChange(base) },
    { name: 'Deliveries', draft: (base) => deliveriesChange(base) },
    {
      name: 'Jobs',
      draft: (base) =>
        draftLinkedDocument(
          base,
          NS + 'entity.location',
          'Jobs',
          'exactDecimal',
          {
            linesLabel: 'Parts',
            valueLabel: 'Quantity',
            stock: 'demandAndTakeWithCost',
            recordCost: true,
            reference: { label: 'Product', target: NS + 'entity.item' },
          },
        ),
    },
  ]) as unknown as {
    authored: { operations: { operationId: string }[]; surfaces: unknown[] };
  };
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
    waiting: () => Promise.reject(new Error('not asked')),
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
    closeStoppedWords({} as never, read(total), 'company', '2026-01-31');
  const named = await words(3);
  assert.deepEqual(
    named.journals.map(({ name, when }) => name + when),
    ['Journal entry 7, to be reversed on 2026-01-31'],
  );
  assert.equal(named.more, 'And 2 more.');
  const unread = await words(-1);
  assert.match(unread.why, /The books were not closed\. A journal was to be/u);
  assert.match(unread.wayOut, /choose Review the reversal/u);
  assert.deepEqual([unread.journals, unread.more], [[], null]);
});
