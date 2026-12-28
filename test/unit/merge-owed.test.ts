/**
 * MERGE-RECORDS-1, review round 1: rules that no stored stage shows. The
 * PostgreSQL proofs are merge-owed, merge-stock and staff-held-money.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { returnedBeforeStart } from '../../packages/canonical-model/src/billing-refusals.js';
import {
  leftOpen,
  partsOf,
} from '../../packages/postgres-provider/src/charge-so-far.js';
import {
  readableOf,
  type LabelFields,
} from '../../packages/postgres-provider/src/record-labels.js';
import { tooHighAtTheEnd } from '../../packages/postgres-provider/src/billing-generate.js';
import { chargeReasons } from '../../packages/postgres-provider/src/record-merge.js';
import { mergeReason } from '../../packages/postgres-provider/src/record-merge-words.js';
import type { MergeRelease } from '../../packages/postgres-provider/src/record-merge-owed.js';
import { finishOf } from '../../packages/postgres-provider/src/record-merge-references.js';
import type { MergeEntity } from '../../packages/postgres-provider/src/record-merge-state.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';

const NS = 'northstar.app:';
const entity = {
  entityId: `${NS}entity.custom_hold`,
  columns: [
    { canonicalFieldId: 'f.state', physicalName: 'state' },
    { canonicalFieldId: 'f.balance', physicalName: 'balance' },
  ],
  derivedStateFields: [],
} as unknown as MergeEntity;
const release = (role: string) =>
  ({
    storage: { relations: [], entities: [entity] },
    definition: {
      stateMachines: [
        {
          lifecycle: 'active',
          entity: { targetId: entity.entityId },
          stateField: { fieldId: 'f.state' },
          states: [
            { stateId: 's.open', terminal: false },
            { stateId: 's.settled', terminal: true },
            { stateId: 's.void', terminal: true },
          ],
        },
      ],
      openItems: [
        {
          entityId: entity.entityId,
          balanceFieldId: 'f.balance',
          states: { void: 's.void' },
        },
      ],
      openItemPostings: [
        {
          openItemEntityId: entity.entityId,
          counterRole: { defaultRoleId: role, allowedRoleIds: [role] },
        },
      ],
    },
  }) as unknown as MergeRelease;

test('money held for somebody is finished only when it is void, though it is stored settled', () => {
  assert.deepEqual(
    finishOf(release('northstar.ledger:role.other_current_liability'), entity)
      ?.states,
    ['s.void'],
  );
  assert.deepEqual(
    finishOf(release('northstar.ledger:role.cash'), entity)?.states,
    ['s.settled', 's.void'],
  );
});

test('a code withheld from the person is never compared for them', () => {
  const fields: LabelFields = { title: 'f.name', code: 'f.code' };
  const row = (withheldFieldIds?: string[]) =>
    ({
      values: { 'f.name': 'Acme', 'f.code': 'AC-1' },
      ...(withheldFieldIds && { withheldFieldIds }),
    }) as unknown as SemanticRecordDto;
  assert.deepEqual(readableOf(row(), fields), fields);
  assert.deepEqual(readableOf(row(['f.code']), fields), {
    title: 'f.name',
    code: undefined,
  });
  assert.deepEqual(readableOf(undefined, fields), {
    title: undefined,
    code: undefined,
  });
});

test('a hire that ended and was billed too much is not finished until the customer is credited', () => {
  const charge = {
    status: 'charge',
    total: '500.00',
    billed: '500.00',
    unbilled: '0.00',
    currency: 'CAD',
    asOf: '2026-12-01T00:00:00.000Z',
    nothingDueYet: false,
    atEnd: null,
  } as const;
  assert.deepEqual(chargeReasons(charge), []);
  const over = { ...charge, overBilled: ['Billed 100.00 more.'] };
  assert.deepEqual(chargeReasons(over), [{ kind: 'overBilled' }]);
  assert.match(mergeReason(chargeReasons(over)), /has to be credited/u);
  // While time goes on the next bills take it off, and it blocks as running.
  assert.deepEqual(chargeReasons({ ...over, running: { nextBill: null } }), [
    { kind: 'runs', day: null },
  ]);
  assert.deepEqual(chargeReasons(undefined), [{ kind: 'unknown' }]);
});

test('back before the agreed start: nothing is owed, unless an invoice stands or another rule may charge', () => {
  const back = returnedBeforeStart(
    'America/Edmonton',
    { out: '2026-05-04T10:00:00Z', back: '2026-05-04T13:00:00Z' },
    '2026-05-04T15:00:00Z',
    false,
  );
  const line = (issued: boolean, released = false) => ({ issued, released });
  assert.equal(leftOpen(back, 1, []), 'nothing');
  assert.equal(leftOpen(back, 1, [line(true, true)]), 'nothing');
  assert.equal(
    leftOpen(back, 1, [line(true)]),
    'credit',
    'an invoice for time that is not charged was taken for settled',
  );
  assert.equal(
    leftOpen(back, 2, []),
    undefined,
    'what a second price rule may still charge was taken for billed',
  );
  assert.equal(leftOpen(new Error('lost'), 1, []), undefined);
  assert.equal(
    leftOpen(new Error('billing.negativeDifference'), 1, []),
    'credit',
    'more was issued than is owed, and that is an answer',
  );
});

test('a credit settles what was issued too much only when no time is left to charge', () => {
  const quote = {
    lines: [{ differenceCents: '-180000' }, { differenceCents: '0' }],
  };
  const at = (serviceEnd: string | null, end: string) =>
    tooHighAtTheEnd(
      { serviceEnd, asOf: '2026-06-01T00:00:00Z' },
      { cycle: { end }, quote },
    ).length;
  assert.equal(at('2026-05-11T00:00:00Z', '2026-05-11T00:00:00Z'), 1);
  const early = 'time that still runs would never be billed after a credit';
  assert.equal(at(null, '2026-05-29T00:00:00Z'), 0, early);
  assert.equal(at('2026-06-20T00:00:00Z', '2026-06-20T00:00:00Z'), 0, early);
  assert.equal(at('2026-05-30T00:00:00Z', '2026-05-29T00:00:00Z'), 0, early);
});

test('a rule that charges something beside its time is not answered by the refusal of the time', () => {
  const part = (kind: string) => ({ kind });
  assert.equal(partsOf({ components: [part('time')] }), 1);
  assert.equal(
    partsOf({ components: [part('time'), part('percentage')] }),
    1,
    'a percentage of no time is nothing',
  );
  for (const kind of ['fixed', 'meter'])
    assert.ok(
      partsOf({ components: [part('time'), part(kind)] }) > 1,
      `a ${kind} amount beside the time is hidden`,
    );
});

test('a refusal that leaves nothing owed is an answer; one that is not known says why', () => {
  const refused = { status: 'refused', reason: 'It is Cancelled.' } as const;
  assert.deepEqual(
    chargeReasons({ ...refused, leaves: 'nothing' }),
    [],
    'a cancelled contract blocks its customer for ever',
  );
  assert.deepEqual(chargeReasons({ ...refused, leaves: 'credit' }), [
    { kind: 'overBilled' },
  ]);
  const unknown = chargeReasons({
    status: 'refused',
    reason: 'Two meter readings have the same date and time.',
  });
  assert.equal(
    mergeReason(unknown),
    'whether all of it was billed could not be worked out (Two meter readings have the same date and time), so open it and settle that first',
  );
  assert.match(mergeReason([{ kind: 'unknown' }]), /so open it and settle/u);
});
