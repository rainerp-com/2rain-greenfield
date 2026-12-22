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
