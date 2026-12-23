/**
 * MERGE-RECORDS-1, review round 1: rules that no stored stage shows. The
 * PostgreSQL proofs are merge-owed, merge-stock and staff-held-money.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readableOf,
  type LabelFields,
} from '../../packages/postgres-provider/src/record-labels.js';
import { chargeReasons } from '../../packages/postgres-provider/src/record-merge.js';
import { mergeReason } from '../../apps/web/src/record-merge.js';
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
